import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/*
  Predvolené meno a kontakt v pätičke vydanej faktúry („Vystavil“, „Telefón“,
  „E-mail“) — presne to, čo by vytlačilo PDF bez zmeny (`kontaktNaDoklade`):
  meno z profilu autora faktúry (pri novej faktúre prihláseného), bez neho
  meno firmy; telefón a e-mail z firmy. Meno autora je v `profiles`, kam RLS
  pustí každého len k sebe — preto server.

  `spravca`: formulár ukáže sekciu len správcovi firmy (owner, admin,
  accountant). Databáza zmenu od iného člena aj tak zahodí
  (spúšťač `faktero_vystavil_kontakt_spravca`).
*/
export const predvolenyKontaktFakturyFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z
      .object({
        company_id: z.string().uuid(),
        invoice_id: z.string().uuid().nullish(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: clen } = await supabase
      .from("company_users")
      .select("role")
      .eq("company_id", data.company_id)
      .eq("user_id", userId)
      .maybeSingle();
    if (!clen) throw new Error("Forbidden");
    const { jeAdminRola } = await import("./opravnenia");
    const { kontaktNaDoklade } = await import("./pata-dokladu");
    const { menoAutora } = await import("./invoice-pdf.server");

    let autor: string | null = userId;
    if (data.invoice_id) {
      // Cez klienta prihláseného — RLS pustí len faktúru jeho firmy.
      const { data: f } = await supabase
        .from("invoices")
        .select("created_by")
        .eq("id", data.invoice_id)
        .eq("company_id", data.company_id)
        .maybeSingle();
      if (!f) throw new Error("Faktúra sa nenašla");
      autor = (f as any).created_by ?? null;
    }
    const { data: firma } = await supabase
      .from("companies")
      .select("name, phone, email")
      .eq("id", data.company_id)
      .maybeSingle();

    return {
      spravca: jeAdminRola((clen as any).role),
      predvolene: kontaktNaDoklade(null, firma as any, await menoAutora(autor)),
    };
  });
