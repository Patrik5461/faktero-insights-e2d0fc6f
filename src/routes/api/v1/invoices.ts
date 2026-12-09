import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const Item = z.object({
  name: z.string().min(1).max(255),
  description: z.string().max(1000).optional().nullable(),
  quantity: z.number().positive().max(1000000),
  unit: z.string().max(20).optional().default("ks"),
  unit_price: z.number().nonnegative().max(10000000),
  // Bez sadzby platí základná sadzba krajiny firmy (neplatiteľ 0 %) — pevných
  // 23 % by českej firme alebo neplatiteľovi vyrobilo chybnú faktúru.
  vat_rate: z.number().min(0).max(100).optional(),
  /*
    Presný základ a DPH riadku tak, ako ich spočítal obchod. E-shop s cenami
    s DPH ráta daň z nezaokrúhleného základu, Faktero zo zaokrúhleného — bez
    týchto polí by faktúra vyšla o cent inak, než zákazník zaplatil. Overujú
    sa proti cene a sadzbe, takže iné sumy než tie, čo z nich vyplývajú,
    neprejdú.
  */
  subtotal: z.number().nonnegative().max(1000000000).optional(),
  vat_amount: z.number().nonnegative().max(1000000000).optional(),
  /** Zľava riadku v % — jednotková cena ostáva pôvodná, zľava je v základe riadku. */
  discount_percent: z.number().min(0).max(100).optional(),
  /** Prenesenie daňovej povinnosti len pri tejto položke (DPH riadku = 0). */
  prenesenie: z.boolean().optional(),
});
const InvoiceInput = z.object({
  customer_id: z.string().uuid().optional().nullable(),
  customer: z
    .object({
      name: z.string().min(1).max(255),
      ico: z.string().max(32).optional().nullable(),
      dic: z.string().max(32).optional().nullable(),
      ic_dph: z.string().max(32).optional().nullable(),
      street: z.string().max(255).optional().nullable(),
      city: z.string().max(120).optional().nullable(),
      zip: z.string().max(20).optional().nullable(),
      country: z.string().max(2).optional().nullable(),
      email: z.string().email().max(255).optional().nullable(),
    })
    .optional(),
  external_id: z.string().max(120).optional().nullable(),
  issue_date: z.string().optional(),
  delivery_date: z.string().optional().nullable(),
  /** Dátum daňovej povinnosti (RRRR-MM-DD); bez neho DUZP, bez DUZP dátum vystavenia. */
  datum_dph: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Dátum v tvare RRRR-MM-DD")
    .optional()
    .nullable(),
  due_date: z.string().optional(),
  variable_symbol: z.string().max(40).optional().nullable(),
  /** Číslo objednávky odberateľa (napr. z e-shopu) — tlačí sa na faktúru a ide do eFaktúry. */
  order_number: z.string().max(60).optional().nullable(),
  // Bez meny platí predvolená mena firmy (CZ firma koruny) — `default("EUR")`
  // by českej firme vystavil faktúru v eurách.
  currency: z
    .string()
    .length(3)
    .transform((m) => m.toUpperCase())
    .optional(),
  payment_method: z.string().max(40).optional().default("bank_transfer"),
  notes: z.string().max(5000).optional().nullable(),
  job_id: z.string().uuid().optional().nullable(),
  /*
    Prenesenie daňovej povinnosti na celej faktúre (DPH = 0, veta podľa typu v PDF).
    Bez neho rozhodne odberateľ (IČ DPH iného štátu EÚ → dodanie do EÚ, mimo EÚ →
    vývoz), ak žiadna položka nemá DPH — pozri `rezimNovejFaktury`.
  */
  reverse_charge: z.boolean().optional(),
  reverse_charge_type: z.enum(["domestic_69", "eu_b2b", "export"]).optional().nullable(),
  eu_plnenie: z.enum(["tovar", "sluzba", "trojstranny"]).optional().nullable(),
  /** Zľava na celý doklad: `percent` (0–100) alebo `amount` (suma bez DPH). */
  discount_type: z.enum(["percent", "amount"]).optional().nullable(),
  discount_value: z.number().min(0).max(10000000).optional(),
  /** Jazyk dokladu; bez neho rozhodne odberateľ, inak firma (spúšťač v databáze). */
  language: z.enum(["sk", "cs", "en", "de", "hu"]).optional().nullable(),
  items: z.array(Item).min(1).max(200),
});

export const Route = createFileRoute("/api/v1/invoices")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handleApi, ok, err } = await import("@/lib/faktero/api-auth.server");
        return handleApi(request, async (ctx) => {
          const url = new URL(request.url);
          const limit = Math.min(parseInt(url.searchParams.get("limit") ?? "50", 10) || 50, 200);
          // Posun pre stránkovanie (offset); bez neho prvých `limit` najnovších, ako doteraz.
          const offset = Math.max(parseInt(url.searchParams.get("offset") ?? "0", 10) || 0, 0);
          const status = url.searchParams.get("status");
          let q = ctx.supabase
            .from("invoices")
            .select("*")
            .eq("company_id", ctx.company_id)
            .is("deleted_at", null)
            .order("created_at", { ascending: false })
            // O riadok viac: podľa neho sa pozná has_more bez druhého dotazu.
            .range(offset, offset + limit);
          if (status) q = q.eq("status", status as any);
          const { data, error } = await q;
          if (error) return err("db_error", error.message, 500);
          const riadky = data ?? [];
          const has_more = riadky.length > limit;
          return ok({
            data: riadky.slice(0, limit),
            has_more,
            next_offset: has_more ? offset + limit : null,
          });
        });
      },
      POST: async ({ request }) => {
        const { handleApi, ok, err } = await import("@/lib/faktero/api-auth.server");
        const { triggerEvent, invoicePayload } =
          await import("@/lib/faktero/webhook-trigger.server");
        return handleApi(request, async (ctx) => {
          const parsed = InvoiceInput.safeParse(ctx.requestBody);
          if (!parsed.success)
            return err("validation_error", "Neplatné dáta faktúry.", 400, parsed.error.flatten());
          const d = parsed.data;
          // Dodací list, pečiatka, účtovné kódy, stav, štítky, komentár, účtovná poznámka.
          const { doplnkyNovejFaktury } = await import("@/lib/faktero/api-evidencia.server");
          const doplnky = await doplnkyNovejFaktury(ctx, ctx.requestBody);
          if (!doplnky.ok) return doplnky.odpoved;

          const { vytvorFakturu } = await import("@/lib/faktero/vytvor-fakturu.server");
          const v = await vytvorFakturu(ctx.supabase, ctx.company_id, {
            ...d,
            doplnky: doplnky.riadok,
          });
          if (!v.ok) return err(v.kod, v.sprava, v.status);
          if (!v.nova) return ok(v.faktura, 200);
          const created = v.faktura;
          await triggerEvent({
            company_id: ctx.company_id,
            event: "invoice.created",
            data: invoicePayload(created),
          });
          return ok(created, 201);
        });
      },
    },
  },
});
