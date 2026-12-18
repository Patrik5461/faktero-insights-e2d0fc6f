/**
 * Označenie faktúr ako uhradených — jadro `bulkMarkPaidFn` (appka, operácia
 * `faktury-uhradene`). Zápis ide klientom prihláseného používateľa (RLS).
 *
 * Koncept treba najprv vystaviť a stornovaná sa neuhrádza — ako na webe;
 * keď nie je čo označiť, povie to hláškou, nie ticho „0 označených“. Dátum
 * úhrady pred vystavením faktúry sa odmietne. `updated` je počet naozaj
 * zapísaných riadkov.
 */
export async function oznacUhradene(
  supabase: any,
  data: { invoiceIds: string[]; paid_at?: string | null },
): Promise<{ updated: number; skipped: number }> {
  const { casUhrady, prekazkaDatumuUhrady, prekazkaUhrady } = await import(
    "./faktura-stav-appky"
  );
  const { dnesBratislava } = await import("./datum-vystavenia");
  // Dátum skontrolovať skôr než čokoľvek zapísať.
  const paidAt = casUhrady(data.paid_at, dnesBratislava());

  const { data: rows, error: selErr } = await supabase
    .from("invoices")
    .select("id, status, company_id, issue_date")
    .in("id", data.invoiceIds)
    // Zmazanú faktúru nemá zmysel označovať za uhradenú.
    .is("deleted_at", null);
  if (selErr) throw new Error(selErr.message);

  type Riadok = { id: string; status: string | null; company_id: string; issue_date: string | null };
  const vsetky: Riadok[] = rows ?? [];
  /* Prekážka stavu (koncept, storno) alebo dátum úhrady pred vystavením. */
  const prekazka = (r: Riadok) =>
    prekazkaUhrady(r) ??
    (r.status !== "paid" ? prekazkaDatumuUhrady(data.paid_at, r.issue_date) : null);
  const odmietnute = vsetky.filter((r) => prekazka(r));
  const eligible = vsetky.filter((r) => r.status !== "paid" && !prekazka(r));
  if (eligible.length === 0) {
    // Jediná (alebo len takéto) faktúra s prekážkou — povedať prečo.
    if (odmietnute.length) throw new Error(prekazka(odmietnute[0])!);
    return { updated: 0, skipped: vsetky.length };
  }

  const { data: zapisane, error: upErr } = await supabase
    .from("invoices")
    .update({ status: "paid", paid_at: paidAt })
    .in(
      "id",
      eligible.map((r) => r.id),
    )
    // Súbežné storno medzi čítaním a zápisom sa neprepíše na „uhradená“.
    .in("status", ["issued", "sent", "overdue"])
    .select("id");
  if (upErr) throw new Error(upErr.message);

  // Skutočne zapísané — faktúra, ktorú medzitým niekto stornoval, sa nepočíta.
  const updated = ((zapisane ?? []) as { id: string }[]).length;
  return {
    updated,
    skipped: vsetky.length - updated,
  };
}
