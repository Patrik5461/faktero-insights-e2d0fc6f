/*
  Tovar, služba, alebo oboje? (vzor „Klasický s prevzatím“, Tony 15. 12. 2026)

  Nad podpisom odberateľa je veta, čo podpisom potvrdzuje — prevzatie tovaru,
  služby, alebo oboch. Položka faktúry typ nemá (ani produkt v cenníku), tak
  sa to odhaduje:

   - väzba na sklad (`stock_item_id`) = tovar,
   - jednotka tovaru (bal., kg, l, m, rol., súpr., …) = tovar,
   - jednotka služby (hod., h, deň, mesiac, paušál, …) = služba,
   - „ks“ a neznáma jednotka nehovoria nič — „ks“ dáva formulár predvolene
     aj službám.

  Tovar len vtedy, keď je aspoň jedna položka určite tovar a žiadna nie je
  služba; služba len vtedy, keď sú službou všetky položky. Všetko ostatné
  (zmes, samé „ks“, prázdna faktúra) = oboje — neistá veta je bezpečnejšia
  ako nesprávna.
*/

export type DruhPlnenia = "tovar" | "sluzba" | "oboje";

const JEDNOTKY_TOVARU = new Set([
  "bal", "balenie", "balení", "kart", "krab", "krabica", "pal", "paleta",
  "kg", "dkg", "g", "t", "q", "l", "ml", "dl", "hl",
  "m", "bm", "mm", "cm", "m2", "m3", "km2",
  "rol", "rolka", "súpr", "supr", "súprava", "souprava", "sada", "set",
  "pár", "par", "fľ", "fl", "tuba", "vrece", "vrecko", "tab", "plech",
]);

const JEDNOTKY_SLUZBY = new Set([
  "hod", "h", "hodina", "hodiny", "hodín", "hodin", "std", "hr", "hrs", "hour", "hours", "óra",
  "min", "minúta", "minúty", "minút",
  "deň", "den", "dni", "dní", "dny", "day", "days", "tag", "tage", "nap",
  "týž", "týždeň", "týden", "week",
  "mes", "mesiac", "mesiace", "mesiacov", "měs", "měsíc", "month", "monat", "hó", "hónap",
  "rok", "roky", "rokov", "year", "jahr", "év",
  "paušál", "pauš", "paušal", "pausch", "pauschale", "flat",
  "služba", "výkon", "úkon", "osobohod", "človekodeň",
]);

function jednotka(unit: unknown): string {
  return String(unit ?? "")
    .trim()
    .toLocaleLowerCase("sk")
    .replace(/²/g, "2")
    .replace(/³/g, "3")
    .replace(/\.$/, "");
}

export function druhPolozky(it: { stock_item_id?: unknown; unit?: unknown }): "tovar" | "sluzba" | null {
  if (it.stock_item_id) return "tovar";
  const j = jednotka(it.unit);
  if (JEDNOTKY_TOVARU.has(j)) return "tovar";
  if (JEDNOTKY_SLUZBY.has(j)) return "sluzba";
  return null;
}

export function druhPlnenia(items: { stock_item_id?: unknown; unit?: unknown }[]): DruhPlnenia {
  const druhy = (items ?? []).map(druhPolozky);
  if (!druhy.length) return "oboje";
  const sluzieb = druhy.filter((d) => d === "sluzba").length;
  const tovarov = druhy.filter((d) => d === "tovar").length;
  if (tovarov && !sluzieb) return "tovar";
  if (sluzieb === druhy.length) return "sluzba";
  return "oboje";
}
