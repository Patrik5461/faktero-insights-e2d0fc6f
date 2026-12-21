/*
  Ktorý z dvojice je originál a smie duplikát ísť do koša — čisté funkcie
  pre scripts/oprava-duplicit-doklado.ts (testy v oprava-duplicit-doklado.test.ts).
*/

export type DokladPara = {
  id: string;
  created_at?: string | null;
  source?: string | null;
  doklado_id?: string | null;
  exported_at?: string | null;
  rucne_upravene_at?: string | null;
  duplicita_potvrdena?: boolean | null;
  locked_at?: string | null;
  uhrady?: unknown[];
  banka?: unknown[];
  prikazy?: number;
  [k: string]: any;
};

const maPlatbu = (d: DokladPara) => Boolean(d.uhrady?.length || d.banka?.length || d.prikazy);

/**
 * Originál: doklad s úhradou / párovaním v banke / príkazom, inak ručne
 * upravený, inak ten bez doklado_id (ľudia s ním pracovali vo Fakteri), inak starší.
 */
export function vyberOriginal(a: DokladPara, b: DokladPara): { original: DokladPara; duplikat: DokladPara; preco: string } {
  const vrat = (o: DokladPara, d: DokladPara, preco: string) => ({ original: o, duplikat: d, preco });
  if (maPlatbu(a) !== maPlatbu(b)) return maPlatbu(a) ? vrat(a, b, "má úhradu / párovanie") : vrat(b, a, "má úhradu / párovanie");
  if (Boolean(a.rucne_upravene_at) !== Boolean(b.rucne_upravene_at))
    return a.rucne_upravene_at ? vrat(a, b, "ručne upravený") : vrat(b, a, "ručne upravený");
  if (Boolean(a.doklado_id) !== Boolean(b.doklado_id))
    return a.doklado_id ? vrat(b, a, "vznikol vo Fakteri (bez doklado_id)") : vrat(a, b, "vznikol vo Fakteri (bez doklado_id)");
  const sa = String(a.created_at ?? "");
  const sb = String(b.created_at ?? "");
  return sa <= sb ? vrat(a, b, "starší") : vrat(b, a, "starší");
}

/** Smie duplikát ísť do koša automaticky? Inak len výpis na ručné rozhodnutie. */
export function mozeDoKosa(original: DokladPara, duplikat: DokladPara): { ok: boolean; dovod: string } {
  if (maPlatbu(duplikat)) return { ok: false, dovod: "duplikát má úhradu / párovanie v banke / príkaz" };
  // Originál podľa úhrady/úpravy je novší kópia — ktorá ostane, nech rozhodne človek (napr. úhrada sa presunie).
  if (String(duplikat.created_at ?? "") < String(original.created_at ?? ""))
    return { ok: false, dovod: "duplikát by bol starší doklad (originál určila úhrada, úprava alebo vznik vo Fakteri) — rozhodnúť ručne, ktorý ostane, prípadne presunúť úhradu" };
  if (duplikat.rucne_upravene_at) return { ok: false, dovod: "duplikát je ručne upravený" };
  if (duplikat.duplicita_potvrdena || original.duplicita_potvrdena)
    return { ok: false, dovod: "niekto potvrdil „nie je duplicita“ (uložené aj tak)" };
  if (duplikat.locked_at || original.locked_at) return { ok: false, dovod: "doklad je zamknutý" };
  if (!original.exported_at || !duplikat.exported_at)
    return { ok: false, dovod: "nie sú odovzdané oba — rozhodnúť, ktorý ostane (Pohoda má len jeden z nich)" };
  return { ok: true, dovod: "jasná duplicita, bez úhrady — do koša" };
}
