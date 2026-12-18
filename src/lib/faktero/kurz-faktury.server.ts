/**
 * Kurz a sumy v domácej mene (`*_eur`) vystavenej faktúry — jadro
 * `prepocitajFakturuFn` (web po vystavení a oprave) a `vystavFakturuFn`
 * (appka, rýchla faktúra, aj faktúra odložená bez signálu, ktorá príde
 * neskôr).
 *
 * Číta aj zapisuje klientom, ktorý dostane — v serverových funkciách je to
 * klient prihláseného používateľa, takže cudziu faktúru odfiltruje RLS a
 * zápis prejde tými istými spúšťačmi (zámok obdobia, Pohoda, história) ako
 * každá iná úprava. Zapisuje sa len to, čo sa naozaj líši.
 */
export async function prepocitajKurzFaktury(
  supabase: any,
  invoiceId: string,
  /**
   * Faktúra pred opravou: deň kurzu (`delivery_date || issue_date`) a mena.
   * Rovnaký deň aj mena ako teraz = kurz ostáva ten uložený. Bez dňa (staré
   * volanie, vystavenie) rozhodne deň čerstvého kurzu (`kurzPoOprave`).
   */
  povodne?: { den?: string | null; mena?: string | null },
): Promise<
  | { prepocitane: false }
  | { prepocitane: true; kurz: number; den: string; danEur: number }
> {
  const { data: f } = await supabase
    .from("invoices")
    .select(
      "id, company_id, currency, issue_date, delivery_date, subtotal, vat_total, total, exchange_rate, exchange_rate_date, exchange_rate_source, subtotal_eur, vat_total_eur, total_eur",
    )
    .eq("id", invoiceId)
    .maybeSingle();
  if (!f) throw new Error("Faktúra sa nenašla.");
  const { kurzPreDoklad, pravidloKurzuFirmy } = await import("./kurzy.server");
  const { domacaMena } = await import("./kurzy");
  const { denKurzuFaktury, kurzPoOprave, zmenyKurzuFaktury, vycistenieKurzuFaktury } =
    await import("./kurz-dokladu");
  // Nemecká firma: mesačný kurz BMF alebo denný ECB podľa nastavenia (§ 16 Abs. 6 UStG).
  const { krajina, nastavenieDe } = await pravidloKurzuFirmy(f.company_id);
  const zapis = async (patch: Record<string, unknown>) => {
    if (!Object.keys(patch).length) return;
    const { error } = await supabase.from("invoices").update(patch).eq("id", f.id);
    if (error) throw new Error(error.message);
  };
  // Doklad v domácej mene firmy (SK → EUR, CZ → CZK) sa neprepočítava; po
  // zmene meny na domácu sa zvyšky kurzu zmažú.
  if (!f.currency || f.currency === domacaMena(krajina)) {
    await zapis(vycistenieKurzuFaktury(f));
    return { prepocitane: false };
  }

  const denTeraz = denKurzuFaktury(f);
  const povodnyDen = String(povodne?.den ?? "").slice(0, 10);
  const povodnaMena = String(povodne?.mena ?? "").trim().toUpperCase();
  const zmenaMeny = !!povodnaMena && povodnaMena !== String(f.currency).toUpperCase();
  const denSaZmenil = zmenaMeny ? true : povodnyDen ? povodnyDen !== denTeraz : undefined;
  // Deň sa nezmenil a kurz je uložený — netreba ho ani hľadať (stačí prepočet súm).
  const maUlozeny = Number(f.exchange_rate) > 0 && f.exchange_rate_source !== "ecb_predbezne";
  const cerstvy =
    denSaZmenil === false && maUlozeny
      ? null
      : await kurzPreDoklad(f.currency, denTeraz, krajina, nastavenieDe);
  const k = kurzPoOprave(f, cerstvy, denSaZmenil);
  if (!k) return { prepocitane: false };
  const patch = zmenyKurzuFaktury(f, k, krajina);
  await zapis(patch);
  const danEur = Number(patch.vat_total_eur ?? f.vat_total_eur ?? 0);
  return { prepocitane: true, kurz: k.kurz, den: k.den, danEur };
}
